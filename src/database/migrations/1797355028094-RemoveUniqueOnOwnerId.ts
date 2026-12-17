import { MigrationInterface, QueryRunner } from 'typeorm';

export class RemoveUniqueOnOwnerId1797355028094 implements MigrationInterface {
  name = 'RemoveUniqueOnOwnerId1797355028094';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "collabdocs_organisations" ALTER COLUMN "document_trash_retention_days" SET DEFAULT '30'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "collabdocs_organisations" ALTER COLUMN "document_trash_retention_days" SET DEFAULT '10'`,
    );
  }
}
