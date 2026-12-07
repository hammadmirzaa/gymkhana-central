CREATE VIEW dbo.vwIssEntry
AS
SELECT     dbo.Category.CGl_Code, SUM(dbo.SalDetail.Amount) AS Amount, dbo.SalDetail.SalNo
FROM         dbo.Item INNER JOIN
                      dbo.Category ON dbo.Item.CatId = dbo.Category.CatId INNER JOIN
                      dbo.SalDetail ON dbo.Item.itemcode = dbo.SalDetail.ItemCode
WHERE     (dbo.Item.asset = 0)
GROUP BY dbo.Category.CGl_Code, dbo.SalDetail.SalNo
