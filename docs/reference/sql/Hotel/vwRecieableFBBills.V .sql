create view vwRecieableFBBills as
SELECT     CDate, BillID, TableNo as GuestName, Net AS Total,0 as Paid,Rtype as CashType
FROM         dbo.BillMain
WHERE     (Status = 'open') AND (BillID = '017038') AND (ResID = 1)
union all
SELECT     CDate, BillId,'' as GuestName, 0 as Total,Amount as Paid,CType as CashType
FROM         dbo.FBCR
WHERE     (BillId = '017038') AND (ResId = 1)
