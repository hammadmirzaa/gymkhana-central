

CREATE VIEW dbo.vwOpenBill
AS
SELECT     BillID, CDate, TableNo, Kot, Guest, NOGuest, GTotal, Net
FROM         dbo.BillMain
WHERE     (Status = 'open')


