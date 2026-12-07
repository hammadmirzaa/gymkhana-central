CREATE VIEW dbo.vwTDOcc
AS
SELECT     dbo.ToDateSr.SR, dbo.ToDateSr.CDate, SUM(dbo.CheckInOut.Male) AS Male, SUM(dbo.CheckInOut.Female) AS Female, SUM(dbo.CheckInOut.Kids) 
                      AS Kids, COUNT(dbo.CheckInOut.Male) AS TDOcc
FROM         dbo.ToDateSr INNER JOIN
                      dbo.CheckInOut ON dbo.ToDateSr.SR = dbo.CheckInOut.SR
GROUP BY dbo.ToDateSr.SR, dbo.ToDateSr.CDate

