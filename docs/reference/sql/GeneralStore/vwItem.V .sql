CREATE VIEW dbo.vwItem
AS
SELECT     dbo.vwStockFinal1.Bal AS Bal, dbo.Item.itemcode, dbo.Item.itemname, dbo.Item.unittype, dbo.Item.pprice, dbo.Item.SPrice
FROM         dbo.vwStockFinal1 INNER JOIN
                      dbo.Item ON dbo.vwStockFinal1.itemCode = dbo.Item.itemcode
