import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { MagicLinkService } from './magic-link.service';
import { ApiResponseDto } from '@/commons/dtos/api-response.dto';
import { MagicLinkRequestDto } from './dto/magic-link.dto';
import { VerifyEmailDto } from '@/email-verification/dto/verify-email.dto';
import {
  type Request as ExRequest,
  type Response as ExResponse,
} from 'express';

@Controller('/api/v1/auth/magic-link')
@ApiTags('AUTHENTICATION -> MAGIC LINK')
export class MagicLinkController {
  constructor(private readonly magicLinkService: MagicLinkService) {}

  @Post('')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Sends a login token to user email address',
    description:
      'Sends a login token to a user email address using a valid, unexpired, single-use verification token.',
  })
  @ApiBadRequestResponse({
    description: 'The emailis invalid or missing.',
  })
  @ApiCreatedResponse({
    example: { message: '', data: {}, success: true },
    type: ApiResponseDto,
  })
  async requestMagicLink(
    @Body() dto: MagicLinkRequestDto,
    @Req() request: ExRequest,
    @Res({ passthrough: true }) response: ExResponse,
  ) {
    return await this.magicLinkService.magicLinkRequest(dto, request, response);
  }

  @Post('verify')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Verify and login a user with magic link',
    description:
      'Verify and login a user with magic link using a valid, unexpired, single-use verification token.',
  })
  @ApiBadRequestResponse({
    description: 'The verification token is invalid or expired.',
  })
  @ApiCreatedResponse({
    description: 'Authentication response.',
    content: {
      'application/json': {
        examples: {
          organisationSelection: {
            summary: 'User must select an organisation',
            value: {
              success: true,
              message: 'Please select an organisation to continue.',
              data: {
                requiresOrganisationSelection: true,
                organisations: [
                  {
                    organisationId: '550e8400-e29b-41d4-a716-446655440000',
                    organisationName: 'Johnson Technologies',
                    role: 'ORG_ADMIN',
                  },
                  {
                    organisationId: '550e8400-e29b-41d4-a716-446655440001',
                    organisationName: 'Beta Solutions',
                    role: 'ORG_MEMBER',
                  },
                ],
              },
            },
          },
          loginSuccessful: {
            summary: 'Login successful',
            value: {
              success: true,
              message: 'Login successful.',
              data: {
                requiresOrganisationSelection: false,
                accessToken: 'your-access-token',
                // refreshToken: 'your-refresh-token',
                tokenType: 'Bearer',
                expiresAt: '2026-12-09T10:30:00.000Z',
                user: {
                  id: '550e8400-e29b-41d4-a716-446655440002',
                  email: 'johnson@example.com',
                  firstName: 'John',
                  lastName: 'Doe',
                },
                organisationId: '550e8400-e29b-41d4-a716-446655440000',
                organisationName: 'Acme Technologies',
                organisationRole: 'ORG_ADMIN',
                membershipId: '550e8400-e29b-41d4-a716-446655440000',
              },
            },
          },
        },
      },
    },
  })
  async verifyEmail(
    @Body() dto: VerifyEmailDto,
    @Req() request: ExRequest,
    @Res({ passthrough: true }) response: ExResponse,
  ) {
    return await this.magicLinkService.verifyEmail(dto, request, response);
  }
}
