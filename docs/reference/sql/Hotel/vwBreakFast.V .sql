CREATE VIEW dbo.vwBreakFast
AS
SELECT     Room, Paper, BrFast, Name, Company, Male + Female + Kids AS Pax
FROM         dbo.CheckInOut
WHERE     (Status = 0) AND (BrFast = 1)
