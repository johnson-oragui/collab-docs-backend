import { MagicLinkRequestDto } from '@/magic-link/dto/magic-link.dto';
import { handleServiceMethodError } from '@/commons/util/errorHandler';
import { UserEntity } from '@/user/user.entity';
import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, IsNull, Not } from 'typeorm';
import { VerifyEmailDto } from '@/email-verification/dto/verify-email.dto';
import { createHash, randomBytes } from 'crypto';
import { ConfigService } from '@nestjs/config';
import { PasswordResetTokenEntity } from '@/password-recovery/password-recovery.entity';
import {
  EmailEventTypeEnum,
  OrganisationMembershipStatusEnum,
  OrganisationStatusEnum,
  RoleScopeEnum,
} from '@/database/database.enums';
import { EmailTemplateService } from '@/email/email-template.service';
import { EmailOutboxService } from '@/email-outbox/email-outbox.service';
import {
  type Request as ExRequest,
  type Response as ExResponse,
} from 'express';
import { ApiResponseDto } from '@/commons/dtos/api-response.dto';
import { CustomJwtService } from '@/jwt-service/jwt.service';
import { OrganisationMembershipEntity } from '@/organisation-memberships/organisation-memberships.entity';
import { LoginOrganisationDto } from '@/auth/dto/login.dto';
import { uuidv7 } from 'uuidv7';
import { convertToCookieMaxAge } from '@/commons/util/convertToCookieMaxAge';
import { StringValue } from '@/jwt-service/jwt.interface';
import { UserSessionService } from '@/user_sessions/user-session.service';
import { MagicLinkSessionEntity } from './magic-link.entity';
import { asyncStore } from '@/commons/storage/async-storage';
import { RedisClientType } from 'redis';
import { RedisService } from '@/redis/redis.service';
import { LoginLockoutService } from '@/login-lockout/login-lockout.service';
import { LoginRateLimitService } from '@/login-lockout/login-rate-limit.service';
import { MembershipPermissionEntity } from '@/membership_permissions/membership_permissions.entity';

@Injectable()
export class MagicLinkService {
  logger = new Logger(MagicLinkService.name);

  magicLinkExpiryMinutes: string;
  magicLinkCookieName: string;
  nodeEnv: string;

  authCookieName: string;
  authRefreshCookieName: string;
  cookieExpiresIn: string;
  cookieRefreshExpiresIn: string;

  redisClient: RedisClientType;
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly configService: ConfigService,
    private readonly emailTemplateService: EmailTemplateService,
    private readonly emailOutboxService: EmailOutboxService,
    private readonly customJwtService: CustomJwtService,

    private readonly userSessionService: UserSessionService,

    private readonly redisService: RedisService,

    private readonly loginLockoutService: LoginLockoutService,

    private readonly loginRateLimitService: LoginRateLimitService,
  ) {
    this.redisClient = this.redisService.getClient();
    const expiryMinutes = Number(
      this.configService.getOrThrow<string>('MAGIC_LINK_EXPIRY_MINUTES'),
    );

    if (!Number.isInteger(expiryMinutes) || expiryMinutes <= 0) {
      throw new Error('MAGIC_LINK_EXPIRY_MINUTES must be a positive integer.');
    }
    this.magicLinkExpiryMinutes = String(expiryMinutes);

    this.magicLinkCookieName = this.configService.getOrThrow(
      'MAGIC_LINK_COOKIE_NAME',
    );
    this.nodeEnv = this.configService.getOrThrow('NODE_ENV');

    this.authRefreshCookieName = this.configService.getOrThrow<string>(
      'AUTH_REFRESH_COOKIE_NAME',
    );
    this.authCookieName =
      this.configService.getOrThrow<string>('AUTH_COOKIE_NAME');

    this.nodeEnv = this.configService.getOrThrow<string>('NODE_ENV');
    this.cookieExpiresIn = this.configService.get<string>('JWT_EXPIRY', '15m');
    this.cookieRefreshExpiresIn = this.configService.get<string>(
      'REFRESH_JWT_EXPIRY',
      '30d',
    );
  }
  async magicLinkRequest(
    dto: MagicLinkRequestDto,
    request: ExRequest,
    response: ExResponse,
  ) {
    try {
      const email = dto.email.trim().toLowerCase();
      const now = new Date();
      const requestId = asyncStore.getStore()?.requestId;
      const metadata = {
        ipAddress: request.ip ?? null,
        userAgent: request.headers['user-agent'] ?? null,
      };

      if (!metadata.ipAddress) {
        throw new ServiceUnavailableException(
          'Unable to determine client IP address.',
        );
      }

      const loginRatelimitLockout =
        await this.loginRateLimitService.consumeLoginRequest(
          metadata.ipAddress,
          true,
        );
      if (!loginRatelimitLockout.allowed) {
        response.setHeader(
          'Retry-After',
          String(loginRatelimitLockout.retryAfterSeconds),
        );

        throw new HttpException(
          {
            message: 'Too many login requests. Please try again later.',
          },
          429,
        );
      }

      const lockoutStatus = await this.loginLockoutService.getLockoutStatus(
        email,
        metadata.ipAddress,
        true,
      );

      if (lockoutStatus.isLocked) {
        response.setHeader(
          'Retry-After',
          String(lockoutStatus.remainingSeconds),
        );
        throw new HttpException(
          {
            message: `Too many failed login attempts. Please try again later in ${Math.ceil(lockoutStatus.remainingSeconds / 60)} minute(s).`,
          },
          429,
        );
      }

      const rawToken = this.getToken();
      const tokenHash = this.hashToken(rawToken);
      const expiresAt = new Date(
        now.getTime() + Number(this.magicLinkExpiryMinutes) * 60 * 1000,
      );

      await this.dataSource.transaction(async (entityManager) => {
        const userRepository = entityManager.getRepository(UserEntity);
        const tokenRepository = entityManager.getRepository(
          PasswordResetTokenEntity,
        );

        const user = await userRepository
          .createQueryBuilder('user')
          .setLock('pessimistic_write')
          .where('user.email = :email', { email })
          .andWhere('user.isActive = :isActive', { isActive: true })
          .andWhere('user.isDeleted = :isDeleted', { isDeleted: false })
          .getOne();

        if (!user) {
          await this.loginLockoutService.recordFailedAttempt(
            email,
            metadata.ipAddress ?? '',
            true,
          );
          this.logger.log(
            `User not found for magic link request. . email: ${email}. requestId: ${requestId}`,
          );
          return;
        }

        const tokenExists = await tokenRepository
          .createQueryBuilder('token')
          .select(['token.id', 'token.expiresAt'])
          .where('token.userId = :userId', { userId: user.id })
          .andWhere('token.expiresAt > :now', { now })
          .andWhere('token.revokedAt IS NULL')
          .andWhere('token.usedAt IS NULL')
          .andWhere('token.purpose = :purpose', {
            purpose: EmailEventTypeEnum.MAGIC_LINK,
          })
          .orderBy('token.createdAt', 'DESC')
          .take(1)
          .getOne();

        if (tokenExists) {
          this.logger.log(
            `An active token has not expired. ${tokenExists.expiresAt.toISOString()}.userId: ${tokenExists.userId}. requestId: ${requestId}`,
          );
          return;
        }

        // Revoke previous unused magiclink tokens for this user.
        await tokenRepository
          .createQueryBuilder()
          .update(PasswordResetTokenEntity)
          .set({ revokedAt: now })
          .where('user_id = :userId', { userId: user.id })
          .andWhere('purpose = :purpose', {
            purpose: EmailEventTypeEnum.MAGIC_LINK,
          })
          .andWhere('used_at IS NULL')
          .andWhere('revoked_at IS NULL')
          .execute();

        // Persist only the token hash.
        await tokenRepository.save(
          tokenRepository.create({
            user: { id: user.id } as UserEntity,
            tokenHash,
            purpose: EmailEventTypeEnum.MAGIC_LINK,
            expiresAt,
            usedAt: null,
            revokedAt: null,
            requestedFromIp: request.ip,
          }),
        );

        const verificationUrl = new URL(
          '/magic-link/verify?auth=magic-link',
          this.configService.getOrThrow<string>('APP_BASE_URL'),
        );

        verificationUrl.searchParams.append('token', rawToken);

        const emailPayload = this.emailTemplateService.createMagicLinkTemplate({
          recipientEmail: user.email,
          recipientName: user.firstName ?? undefined,
          actionUrl: verificationUrl.toString(),
          expiresIn: `${this.magicLinkExpiryMinutes} minutes`,
        });

        await this.emailOutboxService.create(
          entityManager,
          EmailEventTypeEnum.MAGIC_LINK,
          emailPayload,
        );
        await this.loginLockoutService.resetLockout(
          email,
          metadata.ipAddress ?? '',
          true,
        );
      });
      return new ApiResponseDto({
        data: { status: 'success' },
        success: true,
        message: 'If an eligible account exists, a magic link will be sent.',
      });
    } catch (error) {
      return handleServiceMethodError(
        error,
        'Failed to complete Magic-link request',
      );
    }
  }

  async verifyEmail(
    dto: VerifyEmailDto,
    request: ExRequest,
    response: ExResponse,
  ) {
    try {
      if (!dto.token?.trim() || dto.token.length > 256) {
        // console.log(0);
        throw new HttpException(
          { message: 'Invalid or expired magic-link token.' },
          HttpStatus.BAD_REQUEST,
        );
      }
      const transactionTime = new Date();

      const tokenHash = this.hashToken(dto.token);
      // console.log('tokenHash: ', tokenHash);
      const metadata = {
        userAgent: request.headers['user-agent'] ?? 'Unknown',
        ipAddress: request.ip ?? null,
      };

      const organisationId = dto.organisationId;
      // check for specialized cookie here, if present login
      const cookie = request.cookies[this.magicLinkCookieName];

      if ((organisationId && !cookie) || (!organisationId && cookie)) {
        throw new HttpException({ message: 'Invalid request' }, 400);
      }

      // try to authorize user when cookie and organizatioId are provided
      if (cookie && organisationId) {
        // decode token
        const decodedToken = this.customJwtService.verify(cookie);
        // ensure token-type is valid
        if (
          decodedToken.type !== 'magic-link' ||
          !decodedToken.jti ||
          !decodedToken.id ||
          !decodedToken.tokenId
        ) {
          throw new HttpException({ message: 'Invalid Link session' }, 400);
        }

        const data = await this.dataSource.transaction(async (manager) => {
          const membershipRepository = manager.getRepository(
            OrganisationMembershipEntity,
          );
          const tokenRepository = manager.getRepository(
            PasswordResetTokenEntity,
          );
          const magicLinkSessionRepo = manager.getRepository(
            MagicLinkSessionEntity,
          );

          const magicLinkSelectionSession = await magicLinkSessionRepo
            .createQueryBuilder('selection')
            .setLock('pessimistic_write')
            .where('selection.jti = :jti', {
              jti: decodedToken.jti,
            })
            .getOne();

          if (
            !magicLinkSelectionSession ||
            magicLinkSelectionSession.consumedAt ||
            magicLinkSelectionSession.expiresAt <= transactionTime ||
            magicLinkSelectionSession.userId !== decodedToken.id ||
            magicLinkSelectionSession.tokenId !== decodedToken.tokenId ||
            magicLinkSelectionSession.tokenHash !== this.hashToken(cookie)
          ) {
            throw new UnauthorizedException('Invalid or expired link session.');
          }

          // retrieve token-record using unique hashed token
          const existingToken = await tokenRepository
            .createQueryBuilder('token')
            .leftJoinAndSelect('token.user', 'u')
            // lock only the token table alias, rather than locking every table participating in the query.
            .setLock('pessimistic_write', undefined, ['token', 'u'])
            .where('token.tokenHash = :tokenHash', { tokenHash })
            .andWhere('token.purpose = :purpose', {
              purpose: EmailEventTypeEnum.MAGIC_LINK,
            })
            .andWhere('u.isActive IS TRUE')
            .andWhere('u.isDeleted IS FALSE')
            .getOne();

          if (!existingToken) {
            // console.warn(10);
            throw new HttpException(
              { message: 'Magic-link token invalid.' },
              HttpStatus.BAD_REQUEST,
            );
          }

          if (
            existingToken.revokedAt ||
            !existingToken.usedAt // must have been consumed already
          ) {
            // console.warn('here++++++++++++++++++');
            throw new UnauthorizedException('Invalid magic-link token.');
          }
          if (existingToken.expiresAt <= transactionTime) {
            throw new UnauthorizedException('Expired magic-link token.');
          }

          // ensure cookie maches the found user
          if (
            decodedToken.id !== existingToken.user.id ||
            decodedToken.tokenId !== existingToken.id
          ) {
            throw new UnauthorizedException('Invalid link session.');
          }

          // find membership using org-id
          const selectedMembership = await membershipRepository
            .createQueryBuilder('membership')
            .innerJoinAndSelect('membership.user', 'user')
            .innerJoinAndSelect('membership.organisation', 'organisation')
            .innerJoinAndSelect('membership.role', 'role')
            .where('membership.user_id = :userId', {
              userId: existingToken.user.id,
            })
            .andWhere('membership.organisation_id = :organisationId', {
              organisationId: dto.organisationId,
            })
            .andWhere('membership.status = :status', {
              status: OrganisationMembershipStatusEnum.ACTIVE,
            })
            .andWhere('membership.is_deleted = false')
            .andWhere('organisation.status = :organisationStatus', {
              organisationStatus: OrganisationStatusEnum.ACTIVE,
            })
            .andWhere('organisation.isDeleted = false')
            .andWhere('role.scope = :scope', {
              scope: RoleScopeEnum.ORGANISATION,
            })
            .andWhere(
              '(membership.suspendedTill IS NULL OR membership.suspendedTill <= :now)',
              { now: transactionTime },
            )
            .setLock('pessimistic_read', undefined, [
              'membership',
              'organisation',
              'role',
            ])
            .getOne();

          if (!selectedMembership) {
            throw new ForbiddenException(
              'You do not have access to the selected organisation.',
            );
          }

          const membershipPermissionRepo = this.dataSource.getRepository(
            MembershipPermissionEntity,
          );

          const permissionCount = await membershipPermissionRepo.countBy({
            membership: { id: selectedMembership?.id },
            isDeleted: false,
            permission: Not(IsNull()),
          });
          if (permissionCount < 1) {
            throw new HttpException(
              {
                message:
                  'Account lacks active Permission(s). Contact your Organization Admin!',
              },
              HttpStatus.FAILED_DEPENDENCY,
            );
          }

          // create a session only after the organisation context is established.
          const session = await this.userSessionService.createSession(
            {
              userId: selectedMembership.user.id,
              deviceName: null,
              userAgent: metadata.userAgent ?? null,
              ipAddress: metadata.ipAddress ?? null,
              organisationId: selectedMembership.organisation.id,
            },
            manager,
          );

          magicLinkSelectionSession.consumedAt = transactionTime;
          await magicLinkSessionRepo.save(magicLinkSelectionSession);

          // generate the access token using the selected membership context.
          const accessToken = this.customJwtService.sign({
            id: selectedMembership.user.id,
            organisationId: selectedMembership.organisation.id,
            organisationRole: selectedMembership.role.name,
            organisationmembershipId: selectedMembership.id,
            sid: session.sessionId,
            jti: uuidv7(),
          });

          return {
            setRefreshHeader: true,
            clearMagicLinkCookie: true,
            setLoginCookies: true,
            refreshToken: session.refreshToken,
            success: true,
            message: 'Login successful.',
            data: {
              requiresOrganisationSelection: false,
              accessToken,
              tokenType: 'Bearer',
              expiresAt: session.expiresAt,
              user: {
                id: selectedMembership.user.id,
                email: selectedMembership.user.email,
                firstName: selectedMembership.user.firstName,
                lastName: selectedMembership.user.lastName,
              },
              organisationId: selectedMembership.organisation.id,
              organisationName: selectedMembership.organisation.name,
              organisationRole: selectedMembership.role.name,
              membershipId: selectedMembership.id,
            },
          };
        });

        if (data.setRefreshHeader) {
          response.setHeader('X-REFRESH-TOKEN', data.refreshToken);
        }
        if (data.clearMagicLinkCookie) {
          response.clearCookie(this.magicLinkCookieName, {
            httpOnly: true,
            path: '/',
            sameSite: 'lax',
            secure: this.nodeEnv !== 'development',
          });
        }
        if (data.setLoginCookies) {
          response.cookie(this.authCookieName, data.data.accessToken, {
            maxAge: convertToCookieMaxAge(this.cookieExpiresIn as StringValue),
            httpOnly: true,
            path: '/',
            secure: this.nodeEnv !== 'development',
            sameSite: 'lax',
            priority: 'high',
          });
          response.cookie(this.authRefreshCookieName, data.refreshToken, {
            maxAge: convertToCookieMaxAge(
              this.cookieRefreshExpiresIn as StringValue,
            ),
            httpOnly: true,
            path: '/',
            secure: this.nodeEnv !== 'development',
            sameSite: 'lax',
            priority: 'high',
          });
        }

        return new ApiResponseDto({
          data: data.data,
          message: data.message,
          success: data.success,
        });
      }

      const data = await this.dataSource.transaction(async (manager) => {
        const userRepository = manager.getRepository(UserEntity);
        const tokenRepository = manager.getRepository(PasswordResetTokenEntity);
        const membershipRepository = manager.getRepository(
          OrganisationMembershipEntity,
        );
        const magicLinkSessionRepo = manager.getRepository(
          MagicLinkSessionEntity,
        );

        // recheck and lock the token to prevent concurrent consumption.
        const existingToken = await tokenRepository
          .createQueryBuilder('token')
          .leftJoinAndSelect('token.user', 'u')
          // lock only the token table alias, rather than locking every table participating in the query.
          .setLock('pessimistic_write', undefined, ['token', 'u'])
          .where('token.tokenHash = :tokenHash', { tokenHash })
          .andWhere('token.purpose = :purpose', {
            purpose: EmailEventTypeEnum.MAGIC_LINK,
          })
          .andWhere('u.isActive IS TRUE')
          .andWhere('u.isDeleted IS FALSE')
          .getOne();

        if (!existingToken || existingToken.usedAt || existingToken.revokedAt) {
          // console.log(2, ', ', JSON.stringify(existingToken));
          throw new HttpException(
            { message: 'Invalid magic-link token.' },
            HttpStatus.BAD_REQUEST,
          );
        }

        if (existingToken.expiresAt <= transactionTime) {
          // console.log(3);
          throw new HttpException(
            { message: 'Expired magic-link token.' },
            HttpStatus.BAD_REQUEST,
          );
        }

        // Consume this token.
        existingToken.usedAt = transactionTime;
        await tokenRepository.save(existingToken);

        if (!existingToken.user.emailVerifiedAt) {
          await userRepository
            .createQueryBuilder('u')
            .update(UserEntity)
            .set({ emailVerifiedAt: transactionTime })
            .where('u.id = :userId', { userId: existingToken.user.id })
            .execute();
        }

        // Revoke all other outstanding MAGIC_LINK tokens.
        await tokenRepository
          .createQueryBuilder()
          .update(PasswordResetTokenEntity)
          .set({ revokedAt: transactionTime })
          .where('user_id = :userId', { userId: existingToken.user.id })
          .andWhere('id != :tokenId', {
            tokenId: existingToken.id,
          })
          .andWhere('purpose = :purpose', {
            purpose: EmailEventTypeEnum.MAGIC_LINK,
          })
          .andWhere('used_at IS NULL')
          .andWhere('revoked_at IS NULL')
          .execute();

        // LOGIN HERE

        // Find all eligible organisation memberships belonging to this user.
        const memberships = await membershipRepository
          .createQueryBuilder('membership')
          .innerJoinAndSelect('membership.organisation', 'organisation')
          .innerJoinAndSelect('membership.role', 'role')
          .innerJoin('membership.user', 'u')
          .where('u.id = :userId', { userId: existingToken.user.id })
          .andWhere('membership.status = :membershipStatus', {
            membershipStatus: OrganisationMembershipStatusEnum.ACTIVE,
          })
          .andWhere('membership.isDeleted = :membershipDeleted', {
            membershipDeleted: false,
          })
          .andWhere('organisation.status = :organisationStatus', {
            organisationStatus: OrganisationStatusEnum.ACTIVE,
          })
          .andWhere('organisation.isDeleted = :organisationDeleted', {
            organisationDeleted: false,
          })
          .andWhere('role.scope = :roleScope', {
            roleScope: RoleScopeEnum.ORGANISATION,
          })
          .andWhere(
            '(membership.suspendedTill IS NULL OR membership.suspendedTill <= :now)',
            { now: transactionTime },
          )
          .setLock('pessimistic_read', undefined, [
            'membership',
            'organisation',
            'role',
          ])
          .getMany();

        // No eligible organisation means the user cannot proceed.
        if (memberships.length < 1) {
          return {
            success: false,
            message: 'You do not have an eligible organisation membership.',
            data: { status: 'no organization' },
          };
        }

        let selectedMembership: OrganisationMembershipEntity | undefined;

        if (memberships.length === 1) {
          selectedMembership = memberships[0];

          const membershipPermissionRepo = this.dataSource.getRepository(
            MembershipPermissionEntity,
          );

          const permissionCount = await membershipPermissionRepo.countBy({
            membership: { id: selectedMembership?.id },
            isDeleted: false,
            permission: Not(IsNull()),
          });
          if (permissionCount < 1) {
            throw new HttpException(
              {
                message:
                  'Account lacks active Permission(s). Contact your Organization Admin!',
              },
              HttpStatus.FAILED_DEPENDENCY,
            );
          }

          // create a session only after the organisation context is established.
          const session = await this.userSessionService.createSession(
            {
              userId: existingToken.user.id,
              deviceName: null,
              userAgent: metadata.userAgent ?? null,
              ipAddress: metadata.ipAddress ?? null,
              organisationId: selectedMembership.organisation.id,
            },
            manager,
          );

          // generate the access token using the selected membership context.
          const accessToken = this.customJwtService.sign({
            id: existingToken.user.id,
            organisationId: selectedMembership.organisation.id,
            organisationRole: selectedMembership.role.name,
            organisationmembershipId: selectedMembership.id,
            sid: session.sessionId,
            jti: uuidv7(),
          });

          return {
            setRefreshHeader: true,
            clearMagicLinkCookie: true,
            setLoginCookies: true,
            refreshToken: session.refreshToken,
            success: true,
            message: 'Login successful.',
            data: {
              requiresOrganisationSelection: false,
              accessToken,
              tokenType: 'Bearer',
              expiresAt: session.expiresAt,
              user: {
                id: existingToken.user.id,
                email: existingToken.user.email,
                firstName: existingToken.user.firstName,
                lastName: existingToken.user.lastName,
              },
              organisationId: selectedMembership.organisation.id,
              organisationName: selectedMembership.organisation.name,
              organisationRole: selectedMembership.role.name,
              membershipId: selectedMembership.id,
            },
          };
        }

        // multiple eligible organisations require the user to make a selection.
        const organisations: LoginOrganisationDto[] = memberships.map(
          (membership) => ({
            organisationId: membership.organisation.id,
            organisationName: membership.organisation.name,
            role: membership.role.name,
          }),
        );

        const jti = uuidv7();

        const selectionExpiry = new Date(
          transactionTime.getTime() +
            Number(this.magicLinkExpiryMinutes) * 60 * 1000,
        );

        const magicLinkToken = this.customJwtService.signMagicLinkToken({
          id: existingToken.user.id,
          type: 'magic-link',
          jti,
          userAgent: metadata.userAgent ?? 'Unknown',
          tokenId: existingToken.id,
        });

        await magicLinkSessionRepo.save(
          magicLinkSessionRepo.create({
            jti,
            tokenId: existingToken.id,
            userId: existingToken.user.id,
            tokenHash: this.hashToken(magicLinkToken),
            expiresAt: selectionExpiry,
            consumedAt: null,
          }),
        );

        return {
          setMagicLinkCookie: true,
          magicLinkToken,
          success: true,
          message: 'Please select an organisation to continue.',
          data: {
            requiresOrganisationSelection: true,
            organisations,
          },
        };
      });

      if (!data.success) {
        throw new HttpException({ message: data.message }, 403);
      }

      if (data.setRefreshHeader) {
        response.setHeader('X-REFRESH-TOKEN', data.refreshToken);
      }

      if (data.clearMagicLinkCookie) {
        response.clearCookie(this.magicLinkCookieName, {
          httpOnly: true,
          path: '/',
          sameSite: 'lax',
          secure: this.nodeEnv !== 'development',
        });
      }
      if (data.setLoginCookies) {
        response.cookie(this.authCookieName, data.data.accessToken, {
          maxAge: convertToCookieMaxAge(this.cookieExpiresIn as StringValue),
          httpOnly: true,
          path: '/',
          secure: this.nodeEnv !== 'development',
          sameSite: 'lax',
          priority: 'high',
        });
        response.cookie(this.authRefreshCookieName, data.refreshToken, {
          maxAge: convertToCookieMaxAge(
            this.cookieRefreshExpiresIn as StringValue,
          ),
          httpOnly: true,
          path: '/',
          secure: this.nodeEnv !== 'development',
          sameSite: 'lax',
          priority: 'high',
        });
      }

      if (data.setMagicLinkCookie) {
        // set a specialized cookie here
        response.cookie(this.magicLinkCookieName, data.magicLinkToken, {
          maxAge: Number(this.magicLinkExpiryMinutes) * 60 * 1000,
          httpOnly: true,
          path: '/',
          sameSite: 'lax',
          secure: this.nodeEnv !== 'development',
        });
      }
      return new ApiResponseDto({
        data: data.data,
        message: data.message,
        success: true,
      });
    } catch (error) {
      return handleServiceMethodError(
        error,
        'Failed to complete Magic-link verification',
      );
    }
  }

  private hashToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }

  private getToken(): string {
    return randomBytes(32).toString('base64url');
  }
}
