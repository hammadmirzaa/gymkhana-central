CREATE VIEW dbo.vwFoodCost3
AS
SELECT     dbo.SalMain.Depart, dbo.SalMain.TDate, SUM(dbo.SalDetail.Amount) AS FoodIss
FROM         dbo.Item INNER JOIN
                      dbo.SalDetail ON dbo.Item.itemcode = dbo.SalDetail.ItemCode INNER JOIN
                      dbo.SalMain ON dbo.SalDetail.SalNo = dbo.SalMain.SalNo INNER JOIN
                      dbo.MainHead ON dbo.Item.HeadID = dbo.MainHead.HeadID
WHERE     (dbo.MainHead.Name = 'Food Item')
GROUP BY dbo.SalMain.Depart, dbo.SalMain.TDate
