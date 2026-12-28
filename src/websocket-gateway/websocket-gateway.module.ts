import { Module } from '@nestjs/common';
import { WebSocketNotificationsGateway } from './websocket-gateway';
import { CustomJwtModule } from '@/jwt-service/jwt.module';
import { UserSessionModule } from '@/user_sessions/user-session.module';

@Module({
  imports: [CustomJwtModule, UserSessionModule],
  providers: [WebSocketNotificationsGateway],
  exports: [WebSocketNotificationsGateway],
})
export class WebsocketGatewayModule {}
