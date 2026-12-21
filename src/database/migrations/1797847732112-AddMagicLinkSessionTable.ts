import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddMagicLinkSessionTable1797847732112 implements MigrationInterface {
  name = 'AddMagicLinkSessionTable1797847732112';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "collabdocs_magic_link_selection_sessions" ("id" uuid NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "is_deleted" boolean NOT NULL DEFAULT false, "jti" uuid NOT NULL, "token_id" uuid NOT NULL, "user_id" uuid NOT NULL, "token_hash" character varying(64) NOT NULL, "expires_at" TIMESTAMP NOT NULL DEFAULT now(), "consumed_at" TIMESTAMP, CONSTRAINT "pk_magic_link_selection_sessions_id" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_magic_link_selection_sessions_id_is_deleted" ON "collabdocs_magic_link_selection_sessions" USING btree ("id", "is_deleted") `,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_magic_link_selection_sessions_expires_at" ON "collabdocs_magic_link_selection_sessions"  ("expires_at") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_magic_link_sessions_jti" ON "collabdocs_magic_link_selection_sessions"  ("jti") `,
    );

    await queryRunner.query(
      `ALTER TYPE "public"."collabdocs_email_outbox_event_type_enum" ADD VALUE IF NOT EXISTS 'MAGIC_LINK'`,
    );
    await queryRunner.query(
      `ALTER TYPE "public"."collabdocs_password_reset_tokens_purpose_enum" ADD VALUE IF NOT EXISTS 'MAGIC_LINK'`,
    );

    await queryRunner.query(
      `ALTER TABLE "collabdocs_magic_link_selection_sessions" ADD CONSTRAINT "fk_magic_link_selection_sessions_user_id_collabdocs_users" FOREIGN KEY ("user_id") REFERENCES "collabdocs_users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "collabdocs_magic_link_selection_sessions" ADD CONSTRAINT "fk_magic_link_selection_sessions_token_id_collabdocs_password_reset_tokens" FOREIGN KEY ("token_id") REFERENCES "collabdocs_password_reset_tokens"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "collabdocs_magic_link_selection_sessions" DROP CONSTRAINT "fk_magic_link_selection_sessions_token_id_collabdocs_password_reset_tokens"`,
    );
    await queryRunner.query(
      `ALTER TABLE "collabdocs_magic_link_selection_sessions" DROP CONSTRAINT "fk_magic_link_selection_sessions_user_id_collabdocs_users"`,
    );
    await queryRunner.query(`DROP INDEX "public"."uq_magic_link_sessions_jti"`);
    await queryRunner.query(
      `DROP INDEX "public"."idx_magic_link_selection_sessions_expires_at"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."idx_magic_link_selection_sessions_id_is_deleted"`,
    );
    await queryRunner.query(
      `DROP TABLE "collabdocs_magic_link_selection_sessions"`,
    );
  }
}
