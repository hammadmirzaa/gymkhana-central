CREATE VIEW dbo.vwBanquetDetail
AS
SELECT     SUM(Grand) AS Grand, SUM(Rec) AS Rec, SUM(Credit) AS Credit
FROM         dbo.vwBanqFinal
