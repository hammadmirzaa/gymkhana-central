-- Reverts 003: removes the view again.
IF OBJECT_ID('dbo.vwBillOpeningMismatch', 'V') IS NOT NULL DROP VIEW dbo.vwBillOpeningMismatch;
GO
DELETE FROM dbo.schema_migrations WHERE name LIKE '003_%';
GO
