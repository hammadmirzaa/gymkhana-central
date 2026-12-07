CREATE VIEW dbo.vwBillCost
AS
SELECT     SUM(ISNULL(dbo.ConsDetail.Qty, 0) * ISNULL(dbo.ConsDetail.Rate, 0)) AS Amount, dbo.ConsMain.ResID, dbo.ConsMain.BillNo
FROM         dbo.ConsMain LEFT OUTER JOIN
                      dbo.ConsDetail ON dbo.ConsMain.ConsId = dbo.ConsDetail.ConsId
GROUP BY dbo.ConsMain.ResID, dbo.ConsMain.BillNo
