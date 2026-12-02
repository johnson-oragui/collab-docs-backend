import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';

import { CustomBaseEntity } from '@/database/base.entity';
import { OrganisationMembershipEntity } from '@/organisation-memberships/organisation-memberships.entity';
import { DocumentEntity } from '@/document/document.entity';

@Entity({ name: 'collabdocs_document_comments' })
@Index('idx_doc_comment_doc_deleted', ['documentId', 'isDeleted'])
@Index('idx_doc_comment_author', ['authorMembershipId'])
export class DocumentCommentEntity extends CustomBaseEntity {
  @Column({ name: 'document_id', type: 'uuid' })
  declare documentId: string;

  @Column({ name: 'request_id', type: 'uuid', nullable: true })
  declare requestId: string | null;

  @ManyToOne(() => DocumentEntity, (document) => document.comments, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'document_id' })
  declare document: DocumentEntity;

  @Column({ name: 'deleted_by_membership_id', type: 'uuid', nullable: true })
  declare deletedByMembershipId: string | null;

  @ManyToOne(() => OrganisationMembershipEntity, {
    onDelete: 'SET NULL',
    nullable: true,
  })
  @JoinColumn({ name: 'deleted_by_membership_id' })
  declare deletedByMembership: OrganisationMembershipEntity | null;

  @Column({ name: 'author_membership_id', type: 'uuid' })
  declare authorMembershipId: string;

  @ManyToOne(() => OrganisationMembershipEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'author_membership_id' })
  declare authorMembership: OrganisationMembershipEntity;

  @Column({ type: 'text' })
  declare content: string;

  @Column({
    name: 'edited_at',
    type: 'timestamptz',
    nullable: true,
    default: null,
    utc: true,
  })
  declare editedAt: Date | null;

  @Column({
    name: 'deleted_at',
    type: 'timestamptz',
    nullable: true,
    default: null,
  })
  declare deletedAt: Date | null;
}
