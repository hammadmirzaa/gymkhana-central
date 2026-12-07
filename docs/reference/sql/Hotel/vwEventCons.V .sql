
CREATE VIEW dbo.vwEventCons
AS
SELECT     dbo.EventConsMain.CDate, dbo.EventConsDetail.ItemCode, SUM(dbo.EventConsDetail.Qty) AS Qty, 
                      SUM(dbo.EventConsDetail.Qty * dbo.EventConsDetail.Rate) AS Amount, 'Main Kitchen' AS Dept
FROM         dbo.EventConsMain INNER JOIN
                      dbo.EventConsDetail ON dbo.EventConsMain.EConsID = dbo.EventConsDetail.EConsId INNER JOIN
                      dbo.vwItem ON dbo.EventConsDetail.ItemCode = dbo.vwItem.itemcode
WHERE     (dbo.EventConsMain.Status = 1)
GROUP BY dbo.EventConsMain.CDate, dbo.EventConsDetail.ItemCode

