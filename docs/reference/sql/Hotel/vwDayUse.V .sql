CREATE VIEW dbo.vwDayUse
AS
SELECT     dbo.vwRoomClos.*, dbo.vwRoomTOcc.Name AS Name, dbo.vwRoomTOcc.NoOfPersons AS NoOfPersons, dbo.vwRoomTOcc.ROOM AS room
FROM         dbo.vwRoomClos INNER JOIN
                      dbo.vwRoomTOcc ON dbo.vwRoomClos.sr = dbo.vwRoomTOcc.SR
