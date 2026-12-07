CREATE VIEW [dbo].[vwStockKitchenF]
AS
SELECT        ItemCode, SUM(OQty) AS OQty, SUM(RQty) AS RQty, SUM(DQty) AS DQty, SUM(CQty) AS CQty, SUM(AQty) AS AQty, Dept
FROM            dbo.vwstockkitchen
GROUP BY ItemCode, Dept

