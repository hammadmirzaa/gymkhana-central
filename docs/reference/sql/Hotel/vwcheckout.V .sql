create view vwcheckout as
SELECT        dbo.vwRoomClos.sr, dbo.vwRoomClos.Rent, dbo.vwRoomClos.Meal, dbo.vwRoomClos.Phone, dbo.vwRoomClos.Landry, dbo.vwRoomClos.Mini, dbo.vwRoomClos.Sundry, dbo.vwRoomClos.Extra, dbo.vwRoomClos.advance, 
                         dbo.vwRoomClos.BedTax, dbo.vwRoomClos.Cafe, dbo.vwRoomClos.marala, dbo.vwRoomClos.pool, dbo.vwRoomClos.hall, dbo.vwRoomChkout.Name, dbo.vwRoomChkout.NoOfPersons, dbo.vwRoomChkout.Room AS roomNo, 
                         dbo.vwRoomChkout.SR AS AC
FROM            dbo.vwRoomClos RIGHT OUTER JOIN
                         dbo.vwRoomChkout ON dbo.vwRoomClos.sr = dbo.vwRoomChkout.SR