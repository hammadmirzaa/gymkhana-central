CREATE VIEW dbo.c_ch_outs
AS
SELECT     TOP 100 PERCENT SR, Room, Name, ArrivalDt, ArrivalTime, CODate
FROM         dbo.CheckInOut
WHERE     (CODate = CONVERT(DATETIME, '2005-09-23 00:00:00', 102))
ORDER BY Room
