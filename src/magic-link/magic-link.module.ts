import { Module } from '@nestjs/common';
import { MagicLinkService } from './magic-link.service';
import { MagicLinkController } from './magic-link.controller';
import { EmailOutboxModule } from '@/email-outbox/email-outbox.module';
import { CustomJwtModule } from '@/jwt-service/jwt.module';
import { UserSessionModule } from '@/user_sessions/user-session.module';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MagicLinkSessionEntity } from './magic-link.entity';
import { LoginLockoutModule } from '@/login-lockout/login-lockout.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([MagicLinkSessionEntity]),
    EmailOutboxModule,
    CustomJwtModule,
    UserSessionModule,
    LoginLockoutModule,
  ],
  providers: [MagicLinkService],
  controllers: [MagicLinkController],
})
export class MagicLinkModule {}
