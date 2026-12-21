import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import jwt, { SignOptions } from 'jsonwebtoken';
import {
  IJWTSignPayloadRequest,
  StringValue,
  TDecodedUser,
} from './jwt.interface';

@Injectable()
export class CustomJwtService {
  secret: string;
  expiresIn: string;
  issuer: string;
  audience: string;

  magicLinkExp: string;
  constructor(private readonly configService: ConfigService) {
    this.secret = this.configService.get<string>('JWT_SECRET', 'ede');
    this.expiresIn = this.configService.get<string>('JWT_EXPIRY', '15m');
    this.issuer = this.configService.get<string>('JWT_ISSUER', 'collabocs');
    this.audience = this.configService.get<string>(
      'JWT_AUDIENCE',
      'collabdocs client',
    );
    this.magicLinkExp = this.configService.getOrThrow(
      'MAGIC_LINK_EXPIRY_MINUTES',
    );
  }

  sign(payload: IJWTSignPayloadRequest): string {
    const options: SignOptions = {
      expiresIn: this.expiresIn as StringValue,
      issuer: this.issuer,
      audience: this.audience,
      subject: payload.id,
    };

    const token = jwt.sign(
      { ...payload, type: 'access' },
      this.secret,
      options,
    );

    return token;
  }

  signMagicLinkToken(payload: {
    id: string;
    type: 'magic-link';
    jti: string;
    userAgent: string;
    tokenId: string;
  }): string {
    const options: SignOptions = {
      expiresIn: `${this.magicLinkExp}m` as StringValue,
      issuer: this.issuer,
      audience: this.audience,
      subject: payload.id,
    };

    const token = jwt.sign(payload, this.secret, options);

    return token;
  }

  verify(token: string): TDecodedUser {
    try {
      return jwt.verify(token, this.secret, {
        issuer: this.issuer,
        audience: this.audience,
      }) as TDecodedUser;
    } catch (e) {
      console.error(e);
      throw new UnauthorizedException('Invalid or expired token');
    }
  }

  decodeToken(token: string): jwt.JwtPayload {
    try {
      return jwt.decode(token) as jwt.JwtPayload;
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }
  }
}
