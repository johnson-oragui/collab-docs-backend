import { UserSessionTokenEntity } from '@/user-session-token/user-session-token.entity';
import { UserSessionEntity } from '@/user_sessions/user-session.entity';
import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UserSessionService } from './user-session.service';
import { ConfigModule } from '@nestjs/config';

@Global()
@Module({
  imports: [
    TypeOrmModule.forFeature([UserSessionEntity, UserSessionTokenEntity]),
    ConfigModule,
  ],
  providers: [UserSessionService],
  exports: [UserSessionService],
})
export class UserSessionModule {}
