-- Reverts 002: removes the Remarks column again (it holds no data the wizard needs).
IF COL_LENGTH('dbo.MemberRegistrationProgresses', 'Remarks') IS NOT NULL
    ALTER TABLE dbo.MemberRegistrationProgresses DROP COLUMN Remarks;
GO
-- also forget that 002 was applied so the migration runner can apply it again later
DELETE FROM dbo.schema_migrations WHERE name LIKE '002_%';
GO
