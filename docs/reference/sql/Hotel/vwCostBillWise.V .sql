CREATE VIEW dbo.vwCostBillWise
AS
SELECT     SUM(ISNULL(dbo.ConsDetail.Qty, 0) * ISNULL(dbo.ConsDetail.Rate, 0)) AS Amount, dbo.ConsMain.ResID, dbo.ConsMain.BillNo, dbo.ConsMain.Code, 
                      dbo.ConsMain.MenuId
FROM         dbo.ConsMain LEFT OUTER JOIN
                      dbo.ConsDetail ON dbo.ConsMain.ConsId = dbo.ConsDetail.ConsId
GROUP BY dbo.ConsMain.ISize, dbo.ConsMain.ResID, dbo.ConsMain.BillNo, dbo.ConsMain.Code, dbo.ConsMain.MenuId
