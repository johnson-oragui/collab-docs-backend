import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDocumentDeletedBy1796153682723 implements MigrationInterface {
  name = 'AddDocumentDeletedBy1796153682723';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "collabdocs_document_comments" ADD "deleted_by_membership_id" uuid NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "collabdocs_document_comments" ADD "deleted_at" TIMESTAMP WITH TIME ZONE`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "collabdocs_document_comments" DROP COLUMN "deleted_at"`,
    );
    await queryRunner.query(
      `ALTER TABLE "collabdocs_document_comments" DROP COLUMN "deleted_by_membership_id"`,
    );
  }
}
