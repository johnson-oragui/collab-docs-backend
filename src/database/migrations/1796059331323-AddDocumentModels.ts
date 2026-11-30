import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDocumentModels1796059331323 implements MigrationInterface {
  name = 'AddDocumentModels1796059331323';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_invitation_permissions" DROP CONSTRAINT "fk_invitation_permissions_invitation_id_collabdocs_organisation"`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_organisation_membership_invitations" DROP CONSTRAINT "fk_organisation_membership_invitations_organisation_id_collabdo"`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_organisation_membership_invitations" DROP CONSTRAINT "fk_organisation_membership_invitations_invited_by_id_collabdocs"`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_organisation_membership_invitations" DROP CONSTRAINT "fk_organisation_membership_invitations_revoked_by_id_collabdocs"`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_organisation_membership_suspension_histories" DROP CONSTRAINT "fk_organisation_membership_suspension_histories_actor_id_collab"`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_organisation_membership_suspension_histories" DROP CONSTRAINT "fk_organisation_membership_suspension_histories_organisation_me"`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_membership_permissions" DROP CONSTRAINT "fk_membership_permissions_membership_id_collabdocs_organisation"`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_notification_recipients" DROP CONSTRAINT "fk_notification_recipients_notification_id_collabdocs_notificat"`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_notification_recipients" DROP CONSTRAINT "fk_notification_recipients_membership_id_collabdocs_organisatio"`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_notifications" DROP CONSTRAINT "fk_notifications_created_by_membership_id_collabdocs_organisati"`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_notification_preferences" DROP CONSTRAINT "fk_notification_preferences_membership_id_collabdocs_organisati"`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_organisation_memberships" DROP CONSTRAINT "fk_organisation_memberships_organisation_id_collabdocs_organisa"`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_organisation_ownership_histories" DROP CONSTRAINT "fk_organisation_ownership_histories_organisation_id_collabdocs_"`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_organisation_ownership_histories" DROP CONSTRAINT "fk_organisation_ownership_histories_previous_owner_id_collabdoc"`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_organisation_ownership_histories" DROP CONSTRAINT "fk_organisation_ownership_histories_new_owner_id_collabdocs_use"`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_role_permission_templates" DROP CONSTRAINT "fk_role_permission_templates_permission_id_collabdocs_permissio"`,
    // );
    // +++++++++++++++++++++
    await queryRunner.query(`
        DO $$ BEGIN
          IF NOT EXISTS (
            SELECT 1
            FROM pg_type t
            JOIN pg_namespace n ON n.oid = t.typnamespace
            WHERE t.typname = 'collabdocs_access_level_enum'
            AND n.nspname = 'public'
          ) THEN
            CREATE TYPE "public"."collabdocs_access_level_enum"
            AS ENUM ('VIEWER', 'COMMENTER', 'EDITOR', 'MANAGER');
          END IF;
        END $$;
      `);
    await queryRunner.query(
      `CREATE TABLE "collabdocs_document_permissions" ("id" uuid NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "is_deleted" boolean NOT NULL DEFAULT false, "document_id" uuid NOT NULL, "organisation_membership_id" uuid NOT NULL, "request_id" uuid, "access_level" "public"."collabdocs_access_level_enum" NOT NULL, "deleted_at" TIMESTAMP WITH TIME ZONE, "granted_by_membership_id" uuid, CONSTRAINT "pk_document_permissions_id" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_document_permissions_id_is_deleted" ON "collabdocs_document_permissions" USING btree ("id", "is_deleted") `,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_doc_perm_membership" ON "collabdocs_document_permissions"  ("organisation_membership_id") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_doc_perm_doc_membership_active" ON "collabdocs_document_permissions"  ("document_id", "organisation_membership_id") WHERE "is_deleted" = false`,
    );
    await queryRunner.query(
      `CREATE TABLE "collabdocs_document_comments" ("id" uuid NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "is_deleted" boolean NOT NULL DEFAULT false, "document_id" uuid NOT NULL, "request_id" uuid, "author_membership_id" uuid NOT NULL, "content" text NOT NULL, "edited_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "pk_document_comments_id" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_document_comments_id_is_deleted" ON "collabdocs_document_comments" USING btree ("id", "is_deleted") `,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_doc_comment_author" ON "collabdocs_document_comments"  ("author_membership_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_doc_comment_doc_deleted" ON "collabdocs_document_comments"  ("document_id", "is_deleted") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."collabdocs_document_status_enum" AS ENUM('PRIVATE', 'ACTIVE', 'ARCHIVED')`,
    );
    await queryRunner.query(`
        DO $$ BEGIN
          IF NOT EXISTS (
            SELECT 1
            FROM pg_type t
            JOIN pg_namespace n ON n.oid = t.typnamespace
            WHERE t.typname = 'collabdocs_document_status_enum'
            AND n.nspname = 'public'
          ) THEN
            CREATE TYPE "public"."collabdocs_document_status_enum"
            AS ENUM ('PRIVATE', 'ACTIVE', 'ARCHIVED');
          END IF;
        END $$;
      `);
    await queryRunner.query(
      `CREATE TABLE "collabdocs_documents" ("id" uuid NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "is_deleted" boolean NOT NULL DEFAULT false, "organisation_id" uuid NOT NULL, "request_id" uuid, "creator_membership_id" uuid NOT NULL, "title" character varying(255) NOT NULL, "content" text, "status" "public"."collabdocs_document_status_enum" NOT NULL DEFAULT 'PRIVATE', "previous_status" "public"."collabdocs_document_status_enum", "role_id" uuid, "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "pk_documents_id" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_documents_id_is_deleted" ON "collabdocs_documents" USING btree ("id", "is_deleted") `,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_doc_deleted_at" ON "collabdocs_documents"  ("deleted_at") `,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_doc_creator_membership" ON "collabdocs_documents"  ("creator_membership_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_doc_org_status_deleted" ON "collabdocs_documents"  ("organisation_id", "status", "is_deleted") `,
    );
    await queryRunner.query(
      `ALTER TABLE "collabdocs_invitation_permissions" ADD "request_id" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "collabdocs_membership_permissions" ADD "request_id" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "collabdocs_notification_outbox" ADD "request_id" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "collabdocs_notification_recipients" ADD "request_id" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "collabdocs_notifications" ADD "request_id" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "collabdocs_notification_preferences" ADD "request_id" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "collabdocs_organisations" ADD "document_trash_retention_days" integer NOT NULL DEFAULT '10'`,
    );
    await queryRunner.query(
      `COMMENT ON COLUMN "collabdocs_organisations"."document_trash_retention_days" IS 'for documents when they are trashed'`,
    );
    // await queryRunner.query(
    //   `ALTER TYPE "public"."collabdocs_notification_outbox_event_type_enum" RENAME TO "collabdocs_notification_outbox_event_type_enum_old"`,
    // );
    // await queryRunner.query(
    //   `CREATE TYPE "public"."collabdocs_notification_outbox_event_type_enum" AS ENUM('NOTIFICATION_PUBLISHED')`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_notification_outbox" ALTER COLUMN "event_type" TYPE "public"."collabdocs_notification_outbox_event_type_enum" USING "event_type"::"text"::"public"."collabdocs_notification_outbox_event_type_enum"`,
    // );
    // await queryRunner.query(
    //   `DROP TYPE "public"."collabdocs_notification_outbox_event_type_enum_old"`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_invitation_permissions" ADD CONSTRAINT "fk_invitation_permissions_invitation_id_collabdocs_organisation_membership_invitations" FOREIGN KEY ("invitation_id") REFERENCES "collabdocs_organisation_membership_invitations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_organisation_membership_invitations" ADD CONSTRAINT "fk_organisation_membership_invitations_organisation_id_collabdocs_organisations" FOREIGN KEY ("organisation_id") REFERENCES "collabdocs_organisations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_organisation_membership_invitations" ADD CONSTRAINT "fk_organisation_membership_invitations_invited_by_id_collabdocs_users" FOREIGN KEY ("invited_by_id") REFERENCES "collabdocs_users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_organisation_membership_invitations" ADD CONSTRAINT "fk_organisation_membership_invitations_revoked_by_id_collabdocs_users" FOREIGN KEY ("revoked_by_id") REFERENCES "collabdocs_users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_organisation_membership_suspension_histories" ADD CONSTRAINT "fk_organisation_membership_suspension_histories_organisation_membership_id_collabdocs_organisation_memberships" FOREIGN KEY ("organisation_membership_id") REFERENCES "collabdocs_organisation_memberships"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_organisation_membership_suspension_histories" ADD CONSTRAINT "fk_organisation_membership_suspension_histories_actor_id_collabdocs_users" FOREIGN KEY ("actor_id") REFERENCES "collabdocs_users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_membership_permissions" ADD CONSTRAINT "fk_membership_permissions_membership_id_collabdocs_organisation_memberships" FOREIGN KEY ("membership_id") REFERENCES "collabdocs_organisation_memberships"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_notification_recipients" ADD CONSTRAINT "fk_notification_recipients_notification_id_collabdocs_notifications" FOREIGN KEY ("notification_id") REFERENCES "collabdocs_notifications"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_notification_recipients" ADD CONSTRAINT "fk_notification_recipients_membership_id_collabdocs_organisation_memberships" FOREIGN KEY ("membership_id") REFERENCES "collabdocs_organisation_memberships"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_notifications" ADD CONSTRAINT "fk_notifications_created_by_membership_id_collabdocs_organisation_memberships" FOREIGN KEY ("created_by_membership_id") REFERENCES "collabdocs_organisation_memberships"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_notification_preferences" ADD CONSTRAINT "fk_notification_preferences_membership_id_collabdocs_organisation_memberships" FOREIGN KEY ("membership_id") REFERENCES "collabdocs_organisation_memberships"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_organisation_memberships" ADD CONSTRAINT "fk_organisation_memberships_organisation_id_collabdocs_organisations" FOREIGN KEY ("organisation_id") REFERENCES "collabdocs_organisations"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_organisation_ownership_histories" ADD CONSTRAINT "fk_organisation_ownership_histories_organisation_id_collabdocs_organisations" FOREIGN KEY ("organisation_id") REFERENCES "collabdocs_organisations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_organisation_ownership_histories" ADD CONSTRAINT "fk_organisation_ownership_histories_previous_owner_id_collabdocs_users" FOREIGN KEY ("previous_owner_id") REFERENCES "collabdocs_users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_organisation_ownership_histories" ADD CONSTRAINT "fk_organisation_ownership_histories_new_owner_id_collabdocs_users" FOREIGN KEY ("new_owner_id") REFERENCES "collabdocs_users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    // );
    await queryRunner.query(
      `ALTER TABLE "collabdocs_document_permissions" ADD CONSTRAINT "fk_document_permissions_document_id_collabdocs_documents" FOREIGN KEY ("document_id") REFERENCES "collabdocs_documents"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "collabdocs_document_permissions" ADD CONSTRAINT "fk_document_permissions_organisation_membership_id_collabdocs_organisation_memberships" FOREIGN KEY ("organisation_membership_id") REFERENCES "collabdocs_organisation_memberships"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "collabdocs_document_comments" ADD CONSTRAINT "fk_document_comments_document_id_collabdocs_documents" FOREIGN KEY ("document_id") REFERENCES "collabdocs_documents"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "collabdocs_document_comments" ADD CONSTRAINT "fk_document_comments_author_membership_id_collabdocs_organisation_memberships" FOREIGN KEY ("author_membership_id") REFERENCES "collabdocs_organisation_memberships"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "collabdocs_documents" ADD CONSTRAINT "fk_documents_organisation_id_collabdocs_organisations" FOREIGN KEY ("organisation_id") REFERENCES "collabdocs_organisations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "collabdocs_documents" ADD CONSTRAINT "fk_documents_creator_membership_id_collabdocs_organisation_memberships" FOREIGN KEY ("creator_membership_id") REFERENCES "collabdocs_organisation_memberships"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "collabdocs_documents" ADD CONSTRAINT "fk_documents_role_id_collabdocs_roles" FOREIGN KEY ("role_id") REFERENCES "collabdocs_roles"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_role_permission_templates" ADD CONSTRAINT "fk_role_permission_templates_permission_id_collabdocs_permissions" FOREIGN KEY ("permission_id") REFERENCES "collabdocs_permissions"("id") ON DELETE CASCADE ON UPDATE CASCADE`,
    // );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_role_permission_templates" DROP CONSTRAINT "fk_role_permission_templates_permission_id_collabdocs_permissions"`,
    // );
    await queryRunner.query(
      `ALTER TABLE "collabdocs_documents" DROP CONSTRAINT "fk_documents_role_id_collabdocs_roles"`,
    );
    await queryRunner.query(
      `ALTER TABLE "collabdocs_documents" DROP CONSTRAINT "fk_documents_creator_membership_id_collabdocs_organisation_memberships"`,
    );
    await queryRunner.query(
      `ALTER TABLE "collabdocs_documents" DROP CONSTRAINT "fk_documents_organisation_id_collabdocs_organisations"`,
    );
    await queryRunner.query(
      `ALTER TABLE "collabdocs_document_comments" DROP CONSTRAINT "fk_document_comments_author_membership_id_collabdocs_organisation_memberships"`,
    );
    await queryRunner.query(
      `ALTER TABLE "collabdocs_document_comments" DROP CONSTRAINT "fk_document_comments_document_id_collabdocs_documents"`,
    );
    await queryRunner.query(
      `ALTER TABLE "collabdocs_document_permissions" DROP CONSTRAINT "fk_document_permissions_organisation_membership_id_collabdocs_organisation_memberships"`,
    );
    await queryRunner.query(
      `ALTER TABLE "collabdocs_document_permissions" DROP CONSTRAINT "fk_document_permissions_document_id_collabdocs_documents"`,
    );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_organisation_ownership_histories" DROP CONSTRAINT "fk_organisation_ownership_histories_new_owner_id_collabdocs_users"`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_organisation_ownership_histories" DROP CONSTRAINT "fk_organisation_ownership_histories_previous_owner_id_collabdocs_users"`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_organisation_ownership_histories" DROP CONSTRAINT "fk_organisation_ownership_histories_organisation_id_collabdocs_organisations"`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_organisation_memberships" DROP CONSTRAINT "fk_organisation_memberships_organisation_id_collabdocs_organisations"`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_notification_preferences" DROP CONSTRAINT "fk_notification_preferences_membership_id_collabdocs_organisation_memberships"`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_notifications" DROP CONSTRAINT "fk_notifications_created_by_membership_id_collabdocs_organisation_memberships"`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_notification_recipients" DROP CONSTRAINT "fk_notification_recipients_membership_id_collabdocs_organisation_memberships"`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_notification_recipients" DROP CONSTRAINT "fk_notification_recipients_notification_id_collabdocs_notifications"`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_membership_permissions" DROP CONSTRAINT "fk_membership_permissions_membership_id_collabdocs_organisation_memberships"`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_organisation_membership_suspension_histories" DROP CONSTRAINT "fk_organisation_membership_suspension_histories_actor_id_collabdocs_users"`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_organisation_membership_suspension_histories" DROP CONSTRAINT "fk_organisation_membership_suspension_histories_organisation_membership_id_collabdocs_organisation_memberships"`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_organisation_membership_invitations" DROP CONSTRAINT "fk_organisation_membership_invitations_revoked_by_id_collabdocs_users"`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_organisation_membership_invitations" DROP CONSTRAINT "fk_organisation_membership_invitations_invited_by_id_collabdocs_users"`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_organisation_membership_invitations" DROP CONSTRAINT "fk_organisation_membership_invitations_organisation_id_collabdocs_organisations"`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_invitation_permissions" DROP CONSTRAINT "fk_invitation_permissions_invitation_id_collabdocs_organisation_membership_invitations"`,
    // );
    // await queryRunner.query(
    //   `CREATE TYPE "public"."collabdocs_notification_outbox_event_type_enum_old" AS ENUM('NOTIFICATION_PUBLISHED')`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_notification_outbox" ALTER COLUMN "event_type" TYPE "public"."collabdocs_notification_outbox_event_type_enum_old" USING "event_type"::"text"::"public"."collabdocs_notification_outbox_event_type_enum_old"`,
    // );
    // await queryRunner.query(
    //   `DROP TYPE "public"."collabdocs_notification_outbox_event_type_enum"`,
    // );
    // await queryRunner.query(
    //   `ALTER TYPE "public"."collabdocs_notification_outbox_event_type_enum_old" RENAME TO "collabdocs_notification_outbox_event_type_enum"`,
    // );
    await queryRunner.query(
      `COMMENT ON COLUMN "collabdocs_organisations"."document_trash_retention_days" IS 'for documents when they are trashed'`,
    );
    await queryRunner.query(
      `ALTER TABLE "collabdocs_organisations" DROP COLUMN "document_trash_retention_days"`,
    );
    await queryRunner.query(
      `ALTER TABLE "collabdocs_notification_preferences" DROP COLUMN "request_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "collabdocs_notifications" DROP COLUMN "request_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "collabdocs_notification_recipients" DROP COLUMN "request_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "collabdocs_notification_outbox" DROP COLUMN "request_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "collabdocs_membership_permissions" DROP COLUMN "request_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "collabdocs_invitation_permissions" DROP COLUMN "request_id"`,
    );
    await queryRunner.query(`DROP INDEX "public"."idx_doc_org_status_deleted"`);
    await queryRunner.query(`DROP INDEX "public"."idx_doc_creator_membership"`);
    await queryRunner.query(`DROP INDEX "public"."idx_doc_deleted_at"`);
    await queryRunner.query(
      `DROP INDEX "public"."idx_documents_id_is_deleted"`,
    );
    await queryRunner.query(`DROP TABLE "collabdocs_documents"`);
    await queryRunner.query(
      `DROP TYPE "public"."collabdocs_document_status_enum"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."idx_doc_comment_doc_deleted"`,
    );
    await queryRunner.query(`DROP INDEX "public"."idx_doc_comment_author"`);
    await queryRunner.query(
      `DROP INDEX "public"."idx_document_comments_id_is_deleted"`,
    );
    await queryRunner.query(`DROP TABLE "collabdocs_document_comments"`);
    await queryRunner.query(
      `DROP INDEX "public"."uq_doc_perm_doc_membership_active"`,
    );
    await queryRunner.query(`DROP INDEX "public"."idx_doc_perm_membership"`);
    await queryRunner.query(
      `DROP INDEX "public"."idx_document_permissions_id_is_deleted"`,
    );
    await queryRunner.query(`DROP TABLE "collabdocs_document_permissions"`);
    await queryRunner.query(
      `DROP TYPE "public"."collabdocs_access_level_enum"`,
    );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_role_permission_templates" ADD CONSTRAINT "fk_role_permission_templates_permission_id_collabdocs_permissio" FOREIGN KEY ("permission_id") REFERENCES "collabdocs_permissions"("id") ON DELETE CASCADE ON UPDATE CASCADE`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_organisation_ownership_histories" ADD CONSTRAINT "fk_organisation_ownership_histories_new_owner_id_collabdocs_use" FOREIGN KEY ("new_owner_id") REFERENCES "collabdocs_users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_organisation_ownership_histories" ADD CONSTRAINT "fk_organisation_ownership_histories_previous_owner_id_collabdoc" FOREIGN KEY ("previous_owner_id") REFERENCES "collabdocs_users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_organisation_ownership_histories" ADD CONSTRAINT "fk_organisation_ownership_histories_organisation_id_collabdocs_" FOREIGN KEY ("organisation_id") REFERENCES "collabdocs_organisations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_organisation_memberships" ADD CONSTRAINT "fk_organisation_memberships_organisation_id_collabdocs_organisa" FOREIGN KEY ("organisation_id") REFERENCES "collabdocs_organisations"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_notification_preferences" ADD CONSTRAINT "fk_notification_preferences_membership_id_collabdocs_organisati" FOREIGN KEY ("membership_id") REFERENCES "collabdocs_organisation_memberships"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_notifications" ADD CONSTRAINT "fk_notifications_created_by_membership_id_collabdocs_organisati" FOREIGN KEY ("created_by_membership_id") REFERENCES "collabdocs_organisation_memberships"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_notification_recipients" ADD CONSTRAINT "fk_notification_recipients_membership_id_collabdocs_organisatio" FOREIGN KEY ("membership_id") REFERENCES "collabdocs_organisation_memberships"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_notification_recipients" ADD CONSTRAINT "fk_notification_recipients_notification_id_collabdocs_notificat" FOREIGN KEY ("notification_id") REFERENCES "collabdocs_notifications"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_membership_permissions" ADD CONSTRAINT "fk_membership_permissions_membership_id_collabdocs_organisation" FOREIGN KEY ("membership_id") REFERENCES "collabdocs_organisation_memberships"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_organisation_membership_suspension_histories" ADD CONSTRAINT "fk_organisation_membership_suspension_histories_organisation_me" FOREIGN KEY ("organisation_membership_id") REFERENCES "collabdocs_organisation_memberships"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_organisation_membership_suspension_histories" ADD CONSTRAINT "fk_organisation_membership_suspension_histories_actor_id_collab" FOREIGN KEY ("actor_id") REFERENCES "collabdocs_users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_organisation_membership_invitations" ADD CONSTRAINT "fk_organisation_membership_invitations_revoked_by_id_collabdocs" FOREIGN KEY ("revoked_by_id") REFERENCES "collabdocs_users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_organisation_membership_invitations" ADD CONSTRAINT "fk_organisation_membership_invitations_invited_by_id_collabdocs" FOREIGN KEY ("invited_by_id") REFERENCES "collabdocs_users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_organisation_membership_invitations" ADD CONSTRAINT "fk_organisation_membership_invitations_organisation_id_collabdo" FOREIGN KEY ("organisation_id") REFERENCES "collabdocs_organisations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    // );
    // await queryRunner.query(
    //   `ALTER TABLE "collabdocs_invitation_permissions" ADD CONSTRAINT "fk_invitation_permissions_invitation_id_collabdocs_organisation" FOREIGN KEY ("invitation_id") REFERENCES "collabdocs_organisation_membership_invitations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    // );
  }
}
