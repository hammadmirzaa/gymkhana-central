CREATE VIEW dbo.vwDayUseTotal
AS
SELECT     dbo.vwRoomDay.Name, dbo.vwRoomDay.NoOfPersons, dbo.vwRoomDay.Room AS roomNo, dbo.vwRoomDay.SR AS AC, 
                      ISNULL(dbo.vwRoomClos.Rent, 0) + ISNULL(dbo.vwRoomClos.Meal, 0) + ISNULL(dbo.vwRoomClos.Phone, 0) + ISNULL(dbo.vwRoomClos.Landry, 0) 
                      + ISNULL(dbo.vwRoomClos.Mini, 0) + ISNULL(dbo.vwRoomClos.Sundry, 0) + ISNULL(dbo.vwRoomClos.Extra, 0) + ISNULL(dbo.vwRoomClos.BedTax, 0) 
                      + ISNULL(dbo.vwRoomClos.Cafe, 0) + ISNULL(dbo.vwRoomClos.marala, 0) + ISNULL(dbo.vwRoomClos.pool, 0) + ISNULL(dbo.vwRoomClos.hall, 0) 
                      AS TTotal, ISNULL(dbo.vwCheckoutRec.Advance, 0) AS Tadvance, ISNULL(dbo.vwCheckoutRec.Discount, 0) AS discount, 
                      ISNULL(dbo.vwCheckoutRec.Balance, 0) AS PLAc, dbo.vwCheckoutRec.Remarks, ISNULL(dbo.vwCheckoutRec.SaleTax, 0) AS SaleTax, 
                      ISNULL(dbo.vwRoomClos.BedTax, 0) AS BedTax
FROM         dbo.vwRoomDay LEFT OUTER JOIN
                      dbo.vwCheckoutRec ON dbo.vwRoomDay.SR = dbo.vwCheckoutRec.SR LEFT OUTER JOIN
                      dbo.vwRoomClos ON dbo.vwRoomDay.SR = dbo.vwRoomClos.sr
