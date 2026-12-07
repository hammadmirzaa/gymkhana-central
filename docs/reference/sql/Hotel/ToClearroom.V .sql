CREATE VIEW dbo.ToClearroom
AS
SELECT     roomno, status
FROM         dbo.RoomOrders
WHERE     (status = 0)
