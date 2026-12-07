
CREATE VIEW dbo.vwPurEntry
AS
SELECT     dbo.Category.PGl_code, SUM(dbo.PurDetail.Amount) AS Amount, dbo.PurDetail.PurId
FROM         dbo.Item INNER JOIN
                      dbo.Category ON dbo.Item.CatId = dbo.Category.CatId INNER JOIN
                      dbo.PurDetail ON dbo.Item.itemcode = dbo.PurDetail.itemCode
GROUP BY dbo.Category.PGl_code, dbo.PurDetail.PurId

