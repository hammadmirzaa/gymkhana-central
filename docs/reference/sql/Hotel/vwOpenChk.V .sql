
CREATE VIEW dbo.vwOpenChk
AS
SELECT     MIN(dbo.KotMain.Cdate) AS [time], dbo.KotMain.TableNo, MAX(dbo.KotMain.OTaker) AS otaker, SUM(dbo.KotDetail.Amount) AS amount
FROM         dbo.KotMain INNER JOIN
                      dbo.KotDetail ON dbo.KotMain.KotID = dbo.KotDetail.KotID
WHERE     (dbo.KotMain.Status = 0) AND (dbo.KotDetail.Type = 0)
GROUP BY dbo.KotMain.TableNo

