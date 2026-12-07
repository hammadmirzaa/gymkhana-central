-- =============================================
-- Author:		<Author,,Name>
-- Create date: <Create Date,,>
-- Description:	<Description,,>
-- =============================================
CREATE PROCEDURE [dbo].[GetKotDetails]
    @TableNo VARCHAR(Max),
    @ResId INT,
    @CustomerId VARCHAR(Max)
AS
BEGIN
    SET NOCOUNT ON;

    SELECT dbo.KotDetail.Code, dbo.Item.Name, 
           SUM(dbo.KotDetail.Qty) - SUM(ISNULL(dbo.Cancel.Qty, 0)) AS Qty, 
           dbo.KotDetail.ISize, AVG(dbo.KotDetail.Price) as Price,
           SUM(dbo.KotDetail.Amount) - SUM(ISNULL(dbo.Cancel.Amount, 0)) AS Amount, 
           dbo.KotMain.TableNo,MAX(dbo.KotMain.Kot) as Kot, Max(dbo.KotDetail.KotID) as KotID, dbo.KotMain.ResId, dbo.KotDetail.MenuId
    FROM dbo.KotMain
    INNER JOIN dbo.KotDetail ON dbo.KotMain.KotID = dbo.KotDetail.KotID
    INNER JOIN dbo.Item ON dbo.KotDetail.Code = dbo.Item.Code 
        AND dbo.KotDetail.MenuId = dbo.Item.MenuId 
        AND dbo.KotMain.ResId = dbo.Item.ResID
    LEFT OUTER JOIN dbo.Cancel ON dbo.KotDetail.KotID = dbo.Cancel.KotId 
        AND dbo.KotDetail.Code = dbo.Cancel.Code 
        AND dbo.KotDetail.ISize = dbo.Cancel.ISize
    WHERE dbo.KotMain.Status = 0 
        AND dbo.KotDetail.Type = 0 
        AND dbo.KotMain.TableNo = @TableNo 
        AND dbo.KotMain.ResId = @ResId 
        AND dbo.KotMain.CustomerId = @CustomerId
    GROUP BY dbo.KotDetail.Code, dbo.Item.Name, 
             dbo.KotDetail.ISize,
             dbo.KotMain.TableNo, dbo.KotMain.ResId, dbo.KotDetail.MenuId
END