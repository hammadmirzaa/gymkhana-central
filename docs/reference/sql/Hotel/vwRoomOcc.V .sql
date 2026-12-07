CREATE VIEW dbo.vwRoomOcc
AS
SELECT     Name, NoOfPersons, SR, Room
FROM         dbo.CheckInOut
WHERE     (Status = 0)



