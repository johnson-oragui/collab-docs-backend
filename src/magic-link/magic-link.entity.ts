import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';

import { UserEntity } from '@/user/user.entity';
import { PasswordResetTokenEntity } from '@/password-recovery/password-recovery.entity';
import { CustomBaseEntity } from '@/database/base.entity';

@Entity('collabdocs_magic_link_selection_sessions')
@Index('uq_magic_link_sessions_jti', ['jti'], {
  unique: true,
})
@Index('idx_magic_link_selection_sessions_expires_at', ['expiresAt'])
export class MagicLinkSessionEntity extends CustomBaseEntity {
  @Column({ type: 'uuid' })
  jti!: string;

  @Column({ type: 'uuid', name: 'token_id' })
  tokenId!: string;

  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @Column({ type: 'varchar', length: 64, name: 'token_hash' })
  tokenHash!: string;

  @Column({
    type: 'timestamp',
    name: 'expires_at',
    default: () => 'CURRENT_TIMESTAMP',
    utc: true,
  })
  expiresAt!: Date;

  @Column({
    type: 'timestamp',
    nullable: true,
    name: 'consumed_at',
    utc: true,
  })
  consumedAt!: Date | null;

  @ManyToOne(() => UserEntity, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'user_id' })
  user!: UserEntity;

  @ManyToOne(() => PasswordResetTokenEntity, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'token_id' })
  token!: PasswordResetTokenEntity;
}
