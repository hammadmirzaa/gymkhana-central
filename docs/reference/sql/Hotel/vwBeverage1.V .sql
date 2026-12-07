CREATE VIEW dbo.vwBeverage1
AS
SELECT     dbo.BillDetail.BillID, SUM(dbo.BillDetail.Amount) AS Amount, dbo.BillDetail.ResID
FROM         dbo.BillDetail INNER JOIN
                      dbo.Item ON dbo.BillDetail.Code = dbo.Item.Code AND dbo.BillDetail.MenuId = dbo.Item.MenuId
WHERE     (dbo.Item.MainHead = 'Beverage')
GROUP BY dbo.BillDetail.ResID, dbo.BillDetail.BillID
