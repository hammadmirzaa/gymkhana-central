CREATE View vwServicePercentage as select cdate,(sum(total)-sum(discount))* 5/100 as service from billmain Where service > 0 and cDate= '2/7/2006' group by cdate
