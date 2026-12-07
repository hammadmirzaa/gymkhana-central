CREATE VIEW dbo.vwRestaurantSale
AS
SELECT     SUM(dbo.BillMain.GTotal) AS Sa, dbo.restaurant.Name
FROM         dbo.BillMain INNER JOIN
                      dbo.restaurant ON dbo.BillMain.ResID = dbo.restaurant.ResId
WHERE     (dbo.BillMain.CDate >= '1/Oct/2006') AND (dbo.BillMain.CDate < '9/Oct/2006')
GROUP BY dbo.BillMain.ResID, dbo.restaurant.Name
