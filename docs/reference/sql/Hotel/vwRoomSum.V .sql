CREATE VIEW dbo.vwRoomSum
AS
SELECT     dbo.vwRoomOcc.Name AS GName, dbo.vwRoomOcc.NoOfPersons AS Noofper, dbo.vwRoomOPen.*, dbo.vwRoomOcc.Room AS RoomNo, 
                      dbo.vwRoomOcc.SR AS AC
FROM         dbo.vwRoomOPen RIGHT OUTER JOIN
                      dbo.vwRoomOcc ON dbo.vwRoomOPen.sr = dbo.vwRoomOcc.SR
