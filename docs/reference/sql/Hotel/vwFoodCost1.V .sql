CREATE VIEW dbo.vwFoodCost1
AS
SELECT     dbo.BillMain.CDate, dbo.restaurant.Name, dbo.vwBeverageSale.Amount AS Beverage, dbo.BillMain.Total AS Food
FROM         dbo.vwBeverageSale INNER JOIN
                      dbo.restaurant ON dbo.vwBeverageSale.ResID = dbo.restaurant.ResId INNER JOIN
                      dbo.BillMain ON dbo.vwBeverageSale.BillID = dbo.BillMain.BillID AND dbo.vwBeverageSale.ResID = dbo.BillMain.ResID

