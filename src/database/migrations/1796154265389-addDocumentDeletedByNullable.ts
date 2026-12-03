import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDocumentDeletedByNullable1796154265389 implements MigrationInterface {
  name = 'AddDocumentDeletedByNullable1796154265389';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "collabdocs_document_comments" ALTER COLUMN "deleted_by_membership_id" DROP NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "collabdocs_document_comments" ALTER COLUMN "deleted_by_membership_id" SET NOT NULL`,
    );
  }
}
