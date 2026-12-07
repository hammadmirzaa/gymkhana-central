
CREATE VIEW dbo.vwMiniCons
AS
SELECT     dbo.MiniConsMain.cdate, dbo.MiniConsDetail.Itemcode, SUM(dbo.MiniConsDetail.qty / dbo.vwItem.Packing) AS Qty, 
                      SUM(dbo.MiniConsDetail.qty * dbo.MiniConsDetail.rate) AS Amount, dbo.MiniConsDetail.dept
FROM         dbo.MiniConsMain INNER JOIN
                      dbo.MiniConsDetail ON dbo.MiniConsMain.Consid = dbo.MiniConsDetail.ConsId INNER JOIN
                      dbo.vwItem ON dbo.MiniConsDetail.Itemcode = dbo.vwItem.itemcode
GROUP BY dbo.MiniConsMain.cdate, dbo.MiniConsDetail.Itemcode, dbo.MiniConsDetail.dept

