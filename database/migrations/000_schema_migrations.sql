-- 000_schema_migrations.sql : bookkeeping tables used by the migration runner. Additive only.
IF OBJECT_ID('dbo.schema_migrations') IS NULL
CREATE TABLE dbo.schema_migrations (
  id          INT IDENTITY(1,1) PRIMARY KEY,
  name        VARCHAR(200) NOT NULL UNIQUE,
  checksum    VARCHAR(64)  NULL,
  applied_at  DATETIME     NOT NULL DEFAULT GETDATE(),
  applied_by  VARCHAR(200) NULL
);
GO
IF OBJECT_ID('dbo.schema_migration_backups') IS NULL
CREATE TABLE dbo.schema_migration_backups (
  id          INT IDENTITY(1,1) PRIMARY KEY,
  migration   VARCHAR(200) NOT NULL,
  object_name VARCHAR(300) NOT NULL,
  definition  NVARCHAR(MAX) NULL,
  backed_up_at DATETIME NOT NULL DEFAULT GETDATE()
);
GO
