-- 002_member_registration_progress_remarks.sql
-- The registration wizard records which of its 6 steps are done in dbo.MemberRegistrationProgresses, but the table
-- has no "Remarks" column that the application writes. Every save failed (and the failure was hidden), so the wizard
-- never remembered a completed step. This adds the missing column.
-- ADDITIVE / SAFE: one nullable column, no existing data or object is changed. Runs once; safe to re-run.
IF COL_LENGTH('dbo.MemberRegistrationProgresses', 'Remarks') IS NULL
    ALTER TABLE dbo.MemberRegistrationProgresses ADD Remarks NVARCHAR(500) NULL;
GO
