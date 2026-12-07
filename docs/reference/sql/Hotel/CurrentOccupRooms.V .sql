
CREATE VIEW dbo.CurrentOccupRooms
AS
SELECT     dbo.CheckInOut.SR, dbo.CheckInOut.Name, dbo.CheckInOut.Room, dbo.Room.Status, dbo.CheckInOut.ArrivalDt, dbo.CheckInOut.ArrivalTime
FROM         dbo.CheckInOut INNER JOIN
                      dbo.Room ON dbo.CheckInOut.Room = dbo.Room.RoomNo INNER JOIN
                      dbo.vwMaxSr ON dbo.CheckInOut.SR = dbo.vwMaxSr.SR
WHERE     (dbo.Room.Status = 'Occupied')

