CREATE VIEW dbo.UseTable
AS
SELECT        dbo.KotDetail.Code, dbo.Item.Name, SUM(dbo.KotDetail.Qty) - SUM(ISNULL(dbo.Cancel.Qty, 0)) AS Qty, dbo.KotDetail.ISize, dbo.KotDetail.Price, SUM(dbo.KotDetail.Amount) - SUM(ISNULL(dbo.Cancel.Amount, 0)) AS Amount, 
                         dbo.KotMain.TableNo, dbo.KotMain.Kot, dbo.KotDetail.KotID, dbo.KotMain.ResId, dbo.KotMain.CustomerId, dbo.KotMain.Name AS MName
FROM            dbo.KotMain INNER JOIN
                         dbo.KotDetail ON dbo.KotMain.KotID = dbo.KotDetail.KotID INNER JOIN
                         dbo.Item ON dbo.KotDetail.Code = dbo.Item.Code AND dbo.KotDetail.MenuId = dbo.Item.MenuId AND dbo.KotMain.ResId = dbo.Item.ResID LEFT OUTER JOIN
                         dbo.Cancel ON dbo.KotDetail.KotID = dbo.Cancel.KotId AND dbo.KotDetail.Code = dbo.Cancel.Code AND dbo.KotDetail.ISize = dbo.Cancel.ISize
WHERE        (dbo.KotMain.Status = 0) AND (dbo.KotDetail.Type = 0)
GROUP BY dbo.KotDetail.Code, dbo.Item.Name, dbo.KotDetail.ISize, dbo.KotDetail.Price, dbo.KotMain.TableNo, dbo.KotMain.Kot, dbo.KotDetail.KotID, dbo.KotMain.ResId, dbo.KotMain.CustomerId, dbo.KotMain.Name
