CREATE view RoomDayTot as
SELECT     ac AS sr, ISNULL(Rent, 0) AS Rent, ISNULL(Meal, 0) AS Meal, ISNULL(Phone, 0) AS Phone, ISNULL(Landry, 0) AS Landry, ISNULL(Mini, 0) AS Mini, 
                      ISNULL(Sundry, 0) AS Sundry, ISNULL(Extra, 0) AS Extra, ISNULL(bedtax, 0) AS BedTax, ISNULL(Cafe, 0) AS Cafe, ISNULL(Marala, 0) AS Marala, 
                      ISNULL(pool, 0) AS pool, ISNULL(hall, 0) AS hall, gName AS name, NoOfPer AS NoOfPersons, Roomno AS roomno, 'OVER NIGHT' AS Type
FROM         dbo.vwroomsum
UNION ALL
SELECT     SR AS sr, ISNULL(Rent, 0) AS Rent, ISNULL(Meal, 0) AS Meal, ISNULL(Phone, 0) AS Phone, ISNULL(Landry, 0) AS Landry, ISNULL(Mini, 0) AS Mini, 
                      ISNULL(Sundry, 0) AS Sundry, ISNULL(Extra, 0) AS Extra, ISNULL(bedtax, 0) AS BedTax, ISNULL(Cafe, 0) AS Cafe, ISNULL(Marala, 0) AS Marala, 
                      ISNULL(pool, 0) AS pool, ISNULL(hall, 0) AS hall, Name, NoOfPersons, Room AS Roomno, 'DAY USE' AS Type
FROM         dbo.vwDayUse
UNION ALL
SELECT     ac AS sr, ISNULL(Rent, 0) AS Rent, ISNULL(Meal, 0) AS Meal, ISNULL(Phone, 0) AS Phone, ISNULL(Landry, 0) AS Landry, ISNULL(Mini, 0) AS Mini, 
                      ISNULL(Sundry, 0) AS Sundry, ISNULL(Extra, 0) AS Extra, ISNULL(bedtax, 0) AS BedTax, ISNULL(Cafe, 0) AS Cafe, ISNULL(Marala, 0) AS Marala, 
                      ISNULL(pool, 0) AS pool, ISNULL(hall, 0) AS hall, Name, NoOfPersons, Roomno AS roomno, 'CHECK OUT' AS Type
FROM         dbo.vwcheckout
