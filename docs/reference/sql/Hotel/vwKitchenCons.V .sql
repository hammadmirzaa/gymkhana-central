CREATE VIEW dbo.vwKitchenCons
AS
SELECT     dbo.ConsMain.CDate, dbo.ConsDetail.ItemCode, SUM(dbo.ConsDetail.Qty / dbo.vwItem.Packing) AS Qty, 
                      SUM(dbo.ConsDetail.Qty * dbo.ConsDetail.Rate) AS Amount, dbo.ConsDetail.Dept
FROM         dbo.ConsMain INNER JOIN
                      dbo.ConsDetail ON dbo.ConsMain.ConsId = dbo.ConsDetail.ConsId INNER JOIN
                      dbo.vwItem ON dbo.ConsDetail.ItemCode = dbo.vwItem.itemcode
GROUP BY dbo.ConsMain.CDate, dbo.ConsDetail.ItemCode, dbo.ConsDetail.Dept
