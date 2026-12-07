


CREATE VIEW dbo.vwMaxSr
AS
SELECT     MAX(SR) AS SR, Room
FROM         dbo.CheckInOut
GROUP BY Room

