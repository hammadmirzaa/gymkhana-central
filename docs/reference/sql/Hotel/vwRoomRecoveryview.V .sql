CREATE VIEW dbo.vwRoomRecoveryview
AS
SELECT     CrNo, AcNo, CDate, Amount, Type, Remarks, Discount, Billtype
FROM         dbo.RoomCR
WHERE     (Billtype = 'Recovery')

