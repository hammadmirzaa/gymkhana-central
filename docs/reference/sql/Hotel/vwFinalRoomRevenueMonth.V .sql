CREATE VIEW dbo.vwFinalRoomRevenueMonth
AS
SELECT     SUM(Rent) AS Rent, CDate
FROM         dbo.vwUpToMonthRoomRevenue
GROUP BY CDate
