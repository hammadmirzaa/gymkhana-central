CREATE VIEW dbo.BillTable
AS
SELECT     dbo.BillDetail.Code, dbo.Item.Name, dbo.BillDetail.Qty, dbo.BillDetail.ISize, dbo.BillDetail.Price, dbo.BillDetail.Amount, dbo.BillMain.TableNo, 
                      dbo.BillMain.ResID
FROM         dbo.Item INNER JOIN
                      dbo.BillDetail ON dbo.Item.Code = dbo.BillDetail.Code AND dbo.Item.MenuId = dbo.BillDetail.MenuId INNER JOIN
                      dbo.BillMain ON dbo.BillDetail.BillID = dbo.BillMain.BillID
WHERE     (dbo.BillMain.Type = 0)
