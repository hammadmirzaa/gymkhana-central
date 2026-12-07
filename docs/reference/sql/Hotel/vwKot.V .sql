CREATE VIEW dbo.vwKot
AS
SELECT     dbo.KotMain.KotID, dbo.KotMain.Cdate, dbo.KotMain.Kot, dbo.KotMain.TableNo, dbo.KotMain.OTaker, dbo.KotMain.UserName, dbo.KotMain.Status, dbo.KotMain.OTime, dbo.KotMain.diff, 
                      dbo.KotMain.ResId, dbo.KotMain.Phone, dbo.KotMain.Name, dbo.KotMain.Address, dbo.KotMain.CustomerType, dbo.KotMain.CustomerId, dbo.KotMain.PStatus, dbo.KotDetail.Code, 
                      dbo.KotDetail.Qty, dbo.KotDetail.ISize, dbo.KotDetail.Price, dbo.KotDetail.Amount, dbo.KotDetail.Type, dbo.KotDetail.MenuId, dbo.KotDetail.served
FROM         dbo.KotMain INNER JOIN
                      dbo.KotDetail ON dbo.KotMain.KotID = dbo.KotDetail.KotID
