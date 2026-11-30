import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
} from 'typeorm';

import { CustomBaseEntity } from '@/database/base.entity';
import {
  DocumentStatusEnum,
  type TDocumentStatusEnum,
} from '@/database/database.enums';
import { OrganisationEntity } from '@/organisations/organisations.entity';
import { OrganisationMembershipEntity } from '@/organisation-memberships/organisation-memberships.entity';
import { DocumentPermissionEntity } from '@/document-permissions/document-permission.entity';
import { DocumentCommentEntity } from '@/document-comment/document-comment.entity';
import { RoleEntity } from '@/roles/roles.entity';

@Entity({ name: 'collabdocs_documents' })
@Index('idx_doc_org_status_deleted', ['organisationId', 'status', 'isDeleted'])
@Index('idx_doc_creator_membership', ['creatorMembershipId'])
@Index('idx_doc_deleted_at', ['deletedAt'])
export class DocumentEntity extends CustomBaseEntity {
  @Column({ name: 'organisation_id', type: 'uuid' })
  declare organisationId: string;

  @Column({ name: 'request_id', type: 'uuid', nullable: true })
  declare requestId: string | null;

  @ManyToOne(() => OrganisationEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'organisation_id' })
  declare organisation: OrganisationEntity;

  @Column({ name: 'creator_membership_id', type: 'uuid' })
  declare creatorMembershipId: string;

  @ManyToOne(() => OrganisationMembershipEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'creator_membership_id' })
  declare creatorMembership: OrganisationMembershipEntity;

  @Column({ type: 'varchar', length: 255 })
  declare title: string;

  @Column({ type: 'text', nullable: true })
  declare content: string | null;

  @Column({
    type: 'enum',
    enum: DocumentStatusEnum,
    enumName: 'collabdocs_document_status_enum',
    default: DocumentStatusEnum.PRIVATE,
  })
  declare status: TDocumentStatusEnum;

  @Column({
    name: 'previous_status',
    type: 'enum',
    enum: DocumentStatusEnum,
    enumName: 'collabdocs_document_status_enum',
    nullable: true,
  })
  declare previousStatus: TDocumentStatusEnum | null;

  @Column({ name: 'role_id', type: 'uuid', nullable: true })
  declare roleId: string | null;

  @ManyToOne(() => RoleEntity, (role) => role.documents, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'role_id' })
  declare role: RoleEntity | null;

  @Column({
    name: 'deleted_at',
    type: 'timestamptz',
    nullable: true,
    default: null,
    utc: true,
  })
  declare deletedAt: Date | null;

  @OneToMany(
    () => DocumentPermissionEntity,
    (permission) => permission.document,
  )
  declare permissions: DocumentPermissionEntity[];

  @OneToMany(() => DocumentCommentEntity, (comment) => comment.document)
  declare comments: DocumentCommentEntity[];
}
