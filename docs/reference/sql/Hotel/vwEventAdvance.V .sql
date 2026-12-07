CREATE VIEW dbo.vwEventAdvance
AS
SELECT     dbo.EventMenuMain.EventNo, ISNULL(dbo.vwEventAdv.Amount, 0) AS Amount, ISNULL(dbo.EventConsMain.ECost, 0) AS ECost, 
                      ISNULL(dbo.EventConsMain.Cost, 0) AS Cost
FROM         dbo.EventMenuMain LEFT OUTER JOIN
                      dbo.EventConsMain ON dbo.EventMenuMain.EventNo = dbo.EventConsMain.EventNo LEFT OUTER JOIN
                      dbo.vwEventAdv ON dbo.EventMenuMain.EventNo = dbo.vwEventAdv.EventNo
