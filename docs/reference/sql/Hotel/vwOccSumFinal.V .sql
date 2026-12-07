create view vwOccSumFinal as
SELECT     sum(TRent) AS TRent,sum(TDRent) AS TDRent, sum(tmale) AS tmale, sum(tfemale) AS tfemale, sum(tkids) AS tkids, sum(tocc) AS tocc, SUM(tdmale) AS tdmale, SUM(tdfemale) AS tdfemale, SUM(tdkids) AS tdkids, 
                      sum(tdocc) AS TdOcc,sum(roomno) as roomno
FROM         vwoccsum






