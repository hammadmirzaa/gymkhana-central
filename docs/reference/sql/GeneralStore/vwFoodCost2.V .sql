CREATE VIEW dbo.vwFoodCost2
AS
SELECT     dbo.SalMain.Depart, dbo.SalMain.TDate, SUM(dbo.SalDetail.Amount) AS BevIss, dbo.MainHead.Name
FROM         dbo.Item INNER JOIN
                      dbo.SalDetail ON dbo.Item.itemcode = dbo.SalDetail.ItemCode INNER JOIN
                      dbo.SalMain ON dbo.SalDetail.SalNo = dbo.SalMain.SalNo INNER JOIN
                      dbo.MainHead ON dbo.Item.HeadID = dbo.MainHead.HeadID
WHERE     (dbo.MainHead.Name = 'Beverage')
GROUP BY dbo.SalMain.Depart, dbo.SalMain.TDate, dbo.MainHead.Name
