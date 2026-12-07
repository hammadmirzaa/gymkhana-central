CREATE VIEW dbo.VIEW2
AS
SELECT     SUM(dbo.VIEW1.Balance) AS Total, dbo.RoomClos.Rent
FROM         dbo.VIEW1 CROSS JOIN
                      dbo.RoomClos
GROUP BY dbo.RoomClos.Rent
