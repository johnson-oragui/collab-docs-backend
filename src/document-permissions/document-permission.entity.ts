import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';

import { CustomBaseEntity } from '@/database/base.entity';
import { OrganisationMembershipEntity } from '@/organisation-memberships/organisation-memberships.entity';
import { DocumentEntity } from '@/document/document.entity';
import {
  DocumentAccessLevelEnum,
  type TDocumentAccessLevelEnum,
} from '@/database/database.enums';

@Entity({ name: 'collabdocs_document_permissions' })
@Index(
  'uq_doc_perm_doc_membership_active',
  ['documentId', 'organisationMembershipId'],
  {
    unique: true,
    where: '"is_deleted" = false',
  },
)
@Index('idx_doc_perm_membership', ['organisationMembershipId'])
export class DocumentPermissionEntity extends CustomBaseEntity {
  @Column({ name: 'document_id', type: 'uuid' })
  declare documentId: string;

  @ManyToOne(() => DocumentEntity, (document) => document.permissions, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'document_id' })
  declare document: DocumentEntity;

  @Column({ name: 'organisation_membership_id', type: 'uuid' })
  declare organisationMembershipId: string;

  @Column({ name: 'request_id', type: 'uuid', nullable: true })
  declare requestId: string | null;

  @ManyToOne(() => OrganisationMembershipEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'organisation_membership_id' })
  declare organisationMembership: OrganisationMembershipEntity;

  @Column({
    name: 'access_level',
    type: 'enum',
    enum: DocumentAccessLevelEnum,
    enumName: 'collabdocs_access_level_enum',
  })
  declare accessLevel: TDocumentAccessLevelEnum;

  @Column({
    nullable: true,
    type: 'timestamptz',
    default: null,
    utc: true,
  })
  declare deletedAt: Date | null;

  @Column({
    name: 'granted_by_membership_id',
    type: 'uuid',
    nullable: true,
  })
  declare grantedByMembershipId: string | null;
}
